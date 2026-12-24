/* 诊断脚本：时间轴便签保存路径，逐场景复现「点了保存但时间轴没有新便签」。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, scenes: [], logs: [] };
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
    const base = store.get();

    // 捕获 store 错误与 toast
    bus.on('store:error', (p) => out.logs.push({ type: 'store:error', msg: p && p.message }));
    const origToast = window.__ff.toast;
    if (typeof origToast === 'function') {
      window.__ff.toast = (msg, ms) => { out.logs.push({ type: 'toast', msg: String(msg) }); return origToast(msg, ms); };
    }

    store.replace({
      ...base,
      sessions: [],
      timelineNotes: {},
      tasks: [
        { id: 'd1', title: '背单词', tag: '学习', estimate: 1, createdAt: 1, done: true, doneAt: 9 },
        { id: 'd2', title: '复习数学', tag: '学习', estimate: 1, createdAt: 2, done: false },
      ],
    }, 'qa-diag-note');
    await sleep(400);
    registry.activate('calendar');
    await waitFor(() => document.querySelector('.calendar-page'));
    await sleep(400);
    document.querySelector('[data-ref="calToday"]').click();
    await sleep(200);

    const openEditor = async () => {
      const add = document.querySelector('[data-ref="tlAdd"]');
      const editorHidden = () => {
        const ed = document.querySelector('.tl-editor');
        return !ed || ed.hidden;
      };
      if (!editorHidden()) {
        // 已开：先关掉
        const cancel = document.querySelector('.tl-editor .btn-ghost');
        if (cancel) cancel.click();
        await sleep(120);
      }
      add.click();
      await sleep(150);
      return document.querySelector('.tl-editor:not([hidden])');
    };
    const fill = (editor, { start, end, text, memo, color }) => {
      const s = editor.querySelector('.tl-time');
      const e = editor.querySelectorAll('.tl-time')[1];
      const t = editor.querySelector('.tl-text');
      const m = editor.querySelector('.tl-memo');
      if (start != null && s) { s.value = start; s.dispatchEvent(new Event('input', { bubbles: true })); }
      if (end != null && e) { e.value = end; e.dispatchEvent(new Event('input', { bubbles: true })); }
      if (text != null && t) { t.value = text; t.dispatchEvent(new Event('input', { bubbles: true })); }
      if (memo != null && m) { m.value = memo; m.dispatchEvent(new Event('input', { bubbles: true })); }
      if (color) {
        const btn = editor.querySelector('button[data-color="' + color + '"]');
        if (btn) btn.click();
      }
    };
    const clickSave = (editor) => {
      const btns = Array.from(editor.querySelectorAll('.tl-editor-actions .btn'));
      const save = btns.find((b) => /保存/.test(b.textContent || ''));
      if (!save) throw new Error('save button missing');
      save.click();
    };
    const noteCount = () => {
      const tn = store.get().timelineNotes || {};
      return (tn[todayKey] || []).length;
    };
    const blockCount = () => document.querySelectorAll('.tl-stage .tl-block.tl-note').length;
    const scene = (name, pass, detail) => out.scenes.push({ name, pass: !!pass, detail });

    // 场景 1：普通新建
    {
      const editor = await openEditor();
      fill(editor, { start: '08:00', end: '09:00', text: '诊断便签一', memo: '备注一', color: 'rose' });
      clickSave(editor);
      await sleep(300);
      const n = noteCount();
      const b = blockCount();
      scene('basic-save', n === 1 && b === 1, { notes: n, blocks: b, data: store.get().timelineNotes[todayKey] });
    }

    // 场景 2：再建一条，开始时间最早（会排在最前）
    {
      const editor = await openEditor();
      fill(editor, { start: '05:00', end: '06:00', text: '诊断便签二', memo: '' });
      clickSave(editor);
      await sleep(300);
      scene('second-save', noteCount() === 2 && blockCount() === 2, { notes: noteCount(), blocks: blockCount() });
    }

    // 场景 3：与已有专注块重叠（先造一条专注）
    {
      store.commit('qa-seed-session', (d) => {
        d.sessions.push({ id: 'q1', kind: 'focus', start: new Date().setHours(14, 0, 0, 0), end: new Date().setHours(15, 0, 0, 0), min: 60, taskId: '', taskTitle: '重叠', completed: true });
      });
      await sleep(200);
      const before = noteCount();
      const editor = await openEditor();
      fill(editor, { start: '14:20', end: '15:00', text: '诊断便签三', memo: '' });
      clickSave(editor);
      await sleep(300);
      scene('overlap-with-focus', noteCount() === before + 1, { notes: noteCount() });
    }

    // 场景 4：24 条上限后，再存一条最早的
    {
      store.commit('qa-fill-notes', (d) => {
        const list = [];
        for (let i = 0; i < 24; i++) {
          list.push({ id: 'fill' + i, start: 9 * 60 + i * 15, end: 9 * 60 + i * 15 + 15, text: '填充' + i, color: 'sage' });
        }
        d.timelineNotes[todayKey] = list;
      });
      await sleep(200);
      const before = noteCount();
      const editor = await openEditor();
      fill(editor, { start: '00:10', end: '00:40', text: '最早的一条', memo: '' });
      clickSave(editor);
      await sleep(300);
      const after = noteCount();
      const inStore = (store.get().timelineNotes[todayKey] || []).some(n => n.text === '最早的一条');
      scene('cap-24-earliest', after === before && inStore ? true : after > before, { before, after, inStore });
    }

    // 场景 5：连续两次快速点击保存
    {
      const editor = await openEditor();
      fill(editor, { start: '10:00', end: '11:00', text: '连点保存', memo: '' });
      const save = Array.from(editor.querySelectorAll('.tl-editor-actions .btn')).find((b) => /保存/.test(b.textContent || ''));
      save.click(); save.click();
      await sleep(300);
      const notes = (store.get().timelineNotes[todayKey] || []).filter(n => n.text === '连点保存').length;
      scene('double-click-save', notes === 1, { dup: notes });
    }

    // 场景 6：内容为空，只有备注 -> 应阻止并保持编辑器打开
    {
      const editor = await openEditor();
      fill(editor, { start: '12:00', end: '13:00', text: '', memo: '只有备注' });
      clickSave(editor);
      await sleep(300);
      const stillOpen = !document.querySelector('.tl-editor').hidden;
      const notes = (store.get().timelineNotes[todayKey] || []).filter(n => n.memo === '只有备注').length;
      scene('empty-text-guard', stillOpen && notes === 0, { stillOpen, notes });
    }

    // 场景 7：模拟 commit 失败（只读/异常），看 UI 是否给出失败提示并保持编辑器
    {
      const editor = await openEditor();
      fill(editor, { start: '16:00', end: '17:00', text: '提交失败', memo: '' });
      const realCommit = store.commit;
      store.commit = () => false;
      clickSave(editor);
      await sleep(300);
      store.commit = realCommit;
      const stillOpen = !document.querySelector('.tl-editor').hidden;
      const saved = (store.get().timelineNotes[todayKey] || []).some(n => n.text === '提交失败');
      scene('commit-false-keeps-editor', stillOpen && !saved, { stillOpen, saved });
    }

    out.ok = out.scenes.every((s) => s.pass);
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
