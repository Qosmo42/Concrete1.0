/* 2.5.26 专项：日历便签保存可靠性 + 补记任务改成手写名称。
   A. 便签：24 条上限不能挤掉刚存的便签；commit 失败不能装作保存成功；
      保存后新块要滚进可视区；编辑 / 校验 / 专注心得保持原行为。
   B. 补记：任务字段是输入框而不是下拉；已完成任务不再出现在候选里；
      自定义名称能落库；同名未完成任务仍沿用 id 与标签，已完成任务不接新记录。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const dk = (d) => {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  };
  const waitFor = async (fn, timeout = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(80);
    }
    return null;
  };
  try {
    const { store, registry, bus } = window.__ff;
    const todayKey = dk(new Date());
    const toasts = [];
    bus.on('store:error', (p) => toasts.push({ type: 'store:error', msg: p && p.message }));

    // toast 抓取：dom.js 的 toast 不经过 bus，这里直接从 DOM 抓文字
    const lastToast = () => {
      const nodes = Array.from(document.querySelectorAll('.toast, .toast-item, [class*="toast"]'));
      const list = nodes.map(n => (n.textContent || '').trim()).filter(Boolean);
      return list.length ? list[list.length - 1] : '';
    };

    const base = store.get();
    store.replace({
      ...base,
      sessions: [],
      timelineNotes: {},
      tasks: [
        { id: 'u1', title: '背单词', tag: '学习', estimate: 1, createdAt: 1, done: false },
        { id: 'c1', title: '复习数学', tag: '学习', estimate: 1, createdAt: 2, done: true, doneAt: 3 },
      ],
    }, 'qa-r88-seed');
    await sleep(500);

    // ---------- A. 便签 ----------
    registry.activate('calendar');
    await waitFor(() => document.querySelector('.calendar-page'));
    await sleep(400);
    document.querySelector('[data-ref="calToday"]').click();
    await sleep(200);

    const stage = () => document.querySelector('.tl-stage');
    const editorOpen = () => {
      const ed = document.querySelector('.tl-editor');
      return !!ed && !ed.hidden;
    };
    const openEditor = async () => {
      if (editorOpen()) {
        const cancel = document.querySelector('.tl-editor .btn-ghost');
        if (cancel) cancel.click();
        await sleep(150);
      }
      document.querySelector('[data-ref="tlAdd"]').click();
      await sleep(160);
      return document.querySelector('.tl-editor:not([hidden])');
    };
    const fillNote = (editor, { start, end, text, memo, color }) => {
      const times = editor.querySelectorAll('.tl-time');
      if (start != null) { times[0].value = start; times[0].dispatchEvent(new Event('input', { bubbles: true })); }
      if (end != null) { times[1].value = end; times[1].dispatchEvent(new Event('input', { bubbles: true })); }
      const t = editor.querySelector('.tl-text');
      if (text != null) { t.value = text; t.dispatchEvent(new Event('input', { bubbles: true })); }
      const m = editor.querySelector('.tl-memo');
      if (memo != null) { m.value = memo; m.dispatchEvent(new Event('input', { bubbles: true })); }
      if (color) {
        const sw = editor.querySelector('button[data-color="' + color + '"]');
        if (sw) sw.click();
      }
    };
    const clickSaveNote = (editor) => {
      const btn = Array.from(editor.querySelectorAll('.tl-editor-actions .btn')).find(b => /保存/.test(b.textContent || ''));
      if (!btn) throw new Error('保存便签按钮缺失');
      btn.click();
    };
    const notesOfDay = () => ((store.get().timelineNotes || {})[todayKey] || []);

    // A1 基本新建：数据、DOM、编辑器状态
    {
      const editor = await openEditor();
      fillNote(editor, { start: '08:00', end: '09:00', text: '回归便签一', memo: '备注回归', color: 'amber' });
      clickSaveNote(editor);
      await sleep(320);
      const list = notesOfDay();
      const saved = list.find(n => n.text === '回归便签一');
      const block = Array.from(stage().querySelectorAll('.tl-block.tl-note')).find(b => (b.textContent || '').includes('回归便签一'));
      check('note-save-basic', !!saved && !!block && !editorOpen(), { notes: list.length, block: !!block, open: editorOpen() });
      check('note-save-memo-color', !!saved && saved.memo === '备注回归' && saved.color === 'amber', saved);
    }

    // A2 保存后滚进可视区：先把时间轴滚回顶部，再存 23:00 的便签
    {
      const scroller = document.querySelector('[data-ref="tlScroll"]');
      scroller.scrollTop = 0;
      await sleep(120);
      const editor = await openEditor();
      fillNote(editor, { start: '23:00', end: '23:40', text: '深夜便签', memo: '' });
      clickSaveNote(editor);
      await sleep(320);
      const block = Array.from(stage().querySelectorAll('.tl-block.tl-note')).find(b => (b.textContent || '').includes('深夜便签'));
      const view = scroller.getBoundingClientRect();
      const box = block ? block.getBoundingClientRect() : null;
      const inView = !!box && box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
      check('note-save-reveal', inView, box && { top: box.top, bottom: box.bottom, viewTop: view.top, viewBottom: view.bottom, scrollTop: scroller.scrollTop });
      check('note-save-reveal-highlight', !!block && block.classList.contains('is-fresh'), block && block.className);
    }

    // A3 24 条上限：新存的早间便签必须留下，淘汰的是最久没动过的那条
    {
      store.commit('qa-r88-fill', (d) => {
        const list = [];
        for (let i = 0; i < 24; i++) {
          list.push({
            id: 'fill' + i,
            start: 9 * 60 + i * 20,
            end: 9 * 60 + i * 20 + 20,
            text: '填充' + i,
            memo: '',
            color: 'sage',
            createdAt: 1000 + i,
            updatedAt: 1000 + i,
          });
        }
        d.timelineNotes[todayKey] = list;
      });
      await sleep(200);
      const before = notesOfDay().length;
      const editor = await openEditor();
      fillNote(editor, { start: '00:10', end: '00:40', text: '最早的一条', memo: '' });
      clickSaveNote(editor);
      await sleep(320);
      const list = notesOfDay();
      const kept = list.some(n => n.text === '最早的一条');
      const evicted = !list.some(n => n.text === '填充0');
      check('note-cap-keeps-new', list.length === 24 && kept && evicted, { before, after: list.length, kept, evicted });
    }

    // A4 commit 失败（只读保护）：编辑器不能关，也不能提示保存成功
    {
      const editor = await openEditor();
      fillNote(editor, { start: '16:00', end: '17:00', text: '写不进去的便签', memo: '' });
      const realCommit = store.commit;
      store.commit = () => false;
      clickSaveNote(editor);
      await sleep(320);
      store.commit = realCommit;
      const stillOpen = editorOpen();
      const saved = notesOfDay().some(n => n.text === '写不进去的便签');
      const toastText = lastToast();
      check('note-commit-false-keeps-editor', stillOpen && !saved, { stillOpen, saved, toast: toastText });
      check('note-commit-false-tells-user', /没保存成功|没写进去/.test(toastText), toastText);
    }

    // A5 编辑已有便签
    {
      const target = notesOfDay().find(n => n.text === '最早的一条');
      const block = Array.from(stage().querySelectorAll('.tl-block.tl-note')).find(b => (b.textContent || '').includes('最早的一条'));
      check('note-edit-block-present', !!target && !!block, { target: !!target, block: !!block });
      if (block) block.click();
      await sleep(220);
      const editor = document.querySelector('.tl-editor:not([hidden])');
      const t = editor && editor.querySelector('.tl-text');
      check('note-edit-prefilled', !!t && t.value === '最早的一条', t && t.value);
      if (t) { t.value = '最早的一条（改）'; t.dispatchEvent(new Event('input', { bubbles: true })); }
      clickSaveNote(editor);
      await sleep(320);
      const list = notesOfDay();
      const updated = list.find(n => n.id === target.id);
      check('note-edit-updates', !!updated && updated.text === '最早的一条（改）' && list.length === 24, { text: updated && updated.text, count: list.length });
    }

    // A6 结束早于开始：拦下并保持编辑器
    {
      const editor = await openEditor();
      fillNote(editor, { start: '18:00', end: '17:00', text: '时间反了', memo: '' });
      clickSaveNote(editor);
      await sleep(260);
      check('note-end-before-start-guard', editorOpen() && !notesOfDay().some(n => n.text === '时间反了'), { open: editorOpen() });
      const cancel = document.querySelector('.tl-editor .btn-ghost');
      if (cancel) cancel.click();
      await sleep(150);
    }

    // A7 读档归一化：25 条里保留最近改过的，不能按开始时间砍
    {
      const model = await import(new URL('app://local/core/model.js', location.href).href);
      const raw = [];
      for (let i = 0; i < 25; i++) {
        raw.push({
          id: 'n' + i,
          start: i * 30,
          end: i * 30 + 30,
          text: '归一' + i,
          color: 'sage',
          createdAt: i,
          updatedAt: i === 0 ? 999999999 : i,
        });
      }
      const norm = model.normalizeData({ ...store.get(), timelineNotes: { [todayKey]: raw } });
      const list = (norm.data.timelineNotes || {})[todayKey] || [];
      check('note-normalize-keeps-recent', list.length === 24 && list.some(n => n.id === 'n0'), { count: list.length, hasN0: list.some(n => n.id === 'n0') });
    }

    // ---------- B. 补记 ----------
    registry.activate('pomodoro');
    await waitFor(() => document.querySelector('.today-log'));
    await sleep(500);
    const openLogEditor = async () => {
      const add = document.querySelector('[data-ref="manualAdd"]');
      if (!add) throw new Error('补记按钮缺失');
      add.click();
      await sleep(200);
      return document.querySelector('[data-ref="logEditor"]');
    };
    const logSaveBtn = () => document.querySelector('[data-ref="logSave"]');
    const logNameInput = () => document.querySelector('[data-ref="logTaskName"]');
    const setLogFields = ({ date, time, min, name }) => {
      const d = document.querySelector('[data-ref="logDate"]');
      const t = document.querySelector('[data-ref="logTime"]');
      const m = document.querySelector('[data-ref="logMin"]');
      if (date != null) d.value = date;
      if (time != null) t.value = time;
      if (min != null) m.value = String(min);
      const n = logNameInput();
      if (name != null) n.value = name;
    };
    const sessionsWith = (text) => (store.get().sessions || []).filter(s => s.manual && s.taskTitle === text);

    // B1 任务字段是输入框，不是下拉
    {
      const editor = await openLogEditor();
      const input = logNameInput();
      check('log-task-is-input', !!input && input.tagName === 'INPUT', input && input.tagName);
      check('log-task-no-select', !editor.querySelector('select') && !editor.querySelector('option'), {
        select: editor.querySelectorAll('select').length,
        option: editor.querySelectorAll('option').length,
      });
      check('log-task-placeholder', !!input && /自定义|比如/.test(input.placeholder || ''), input && input.placeholder);
    }

    // B2 自定义名称落库（没有同名任务）
    {
      setLogFields({ date: todayKey, time: '10:00', min: 30, name: '临时看论文' });
      logSaveBtn().click();
      await sleep(320);
      const list = sessionsWith('临时看论文');
      const s = list[0];
      check('log-custom-name-saved', list.length === 1 && s.min === 30 && !s.taskId && s.tag === '未指定', s && { min: s.min, taskId: s.taskId, tag: s.tag });
      check('log-editor-closed', document.querySelector('[data-ref="logEditor"]').hidden, '');
    }

    // B3 同名未完成任务：沿用 id 与标签
    {
      await openLogEditor();
      setLogFields({ date: todayKey, time: '11:00', min: 20, name: '背单词' });
      logSaveBtn().click();
      await sleep(320);
      const s = sessionsWith('背单词')[0];
      check('log-open-task-linked', !!s && s.taskId === 'u1' && s.tag === '学习', s && { taskId: s.taskId, tag: s.tag });
    }

    // B4 同名已完成任务：不能挂到已完成任务上
    {
      await openLogEditor();
      setLogFields({ date: todayKey, time: '12:00', min: 20, name: '复习数学' });
      logSaveBtn().click();
      await sleep(320);
      const s = sessionsWith('复习数学')[0];
      check('log-completed-task-not-linked', !!s && !s.taskId && s.tag === '未指定', s && { taskId: s.taskId, tag: s.tag });
    }

    // B5 空名称 = 不指定任务
    {
      await openLogEditor();
      setLogFields({ date: todayKey, time: '13:00', min: 15, name: '   ' });
      logSaveBtn().click();
      await sleep(320);
      const list = (store.get().sessions || []).filter(s => s.manual && s.min === 15 && !s.taskTitle);
      check('log-empty-name-ok', list.length === 1 && !list[0].taskId && list[0].tag === '未指定', list[0] && { taskId: list[0].taskId, tag: list[0].tag });
    }

    // B6 编辑旧记录：预填原名
    {
      const row = Array.from(document.querySelectorAll('.today-log-row')).find(r => (r.textContent || '').includes('临时看论文'));
      const editBtn = row && row.querySelector('[data-act="log-edit"]');
      check('log-edit-button-present', !!editBtn, row && (row.textContent || '').trim());
      if (editBtn) {
        editBtn.click();
        await sleep(260);
        check('log-edit-prefill', logNameInput().value === '临时看论文', logNameInput().value);
        // 改名 + 改分钟
        setLogFields({ min: 45, name: '临时看论文（改）' });
        logSaveBtn().click();
        await sleep(320);
        const s = sessionsWith('临时看论文（改）')[0];
        check('log-edit-saved', !!s && s.min === 45, s && { min: s.min, taskId: s.taskId });
      }
    }

    // B7 commit 失败：提示并保持编辑器
    {
      await openLogEditor();
      setLogFields({ date: todayKey, time: '14:00', min: 10, name: '写不进去的补记' });
      const realCommit = store.commit;
      store.commit = () => false;
      logSaveBtn().click();
      await sleep(320);
      store.commit = realCommit;
      const open = !document.querySelector('[data-ref="logEditor"]').hidden;
      const toastText = lastToast();
      check('log-commit-false-keeps-editor', open && sessionsWith('写不进去的补记').length === 0, { open, toast: toastText });
      const cancel = document.querySelector('[data-ref="logCancel"]');
      if (cancel) cancel.click();
      await sleep(150);
    }

    // B8 今日记录里显示自定义名
    {
      const rows = Array.from(document.querySelectorAll('.today-log-row')).map(r => (r.textContent || '').trim()).join(' | ');
      check('log-custom-name-in-today-list', rows.includes('临时看论文（改）'), rows.slice(0, 200));
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
