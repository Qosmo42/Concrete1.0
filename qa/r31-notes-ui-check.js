/* 第三轮：便签 Markdown UI 专项（在主窗口 FF_EVAL 下运行） */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const labels = ['高', 'B', 'I', 'S', 'U', '1.', '左', '右', '中', '图', 'H1', 'H2', 'H3'];
  let noteId = '';
  try {
    const ff = window.__ff;
    ff.registry.activate('notes');
    await sleep(250);
    const page = document.querySelector('.notes-page');
    check('notes-page', !!page, !!page);
    const toolbar = page && page.querySelector('.md-toolbar');
    check('toolbar-exists', !!toolbar, !!toolbar);
    const buttons = toolbar ? Array.from(toolbar.querySelectorAll('.md-btn')) : [];
    check('toolbar-count', buttons.length === 13, buttons.length);
    check('toolbar-labels', buttons.map(b => b.textContent).join('|') === labels.join('|'), buttons.map(b => b.textContent).join('|'));
    const input = page && page.querySelector('[data-ref="input"]');
    check('toolbar-before-input', !!(toolbar && input && toolbar.nextElementSibling === input), !!(toolbar && input && toolbar.nextElementSibling === input));

    input.value = '';
    input.focus();
    input.setSelectionRange(0, 0);
    buttons.find(b => b.dataset.md === 'bold').click();
    check('bold-placeholder', input.value === '**加粗文字**', input.value);
    check('bold-selection', input.selectionStart === 2 && input.selectionEnd === 6, [input.selectionStart, input.selectionEnd]);

    input.value = '标题';
    input.setSelectionRange(0, 0);
    buttons.find(b => b.dataset.md === 'h1').click();
    check('heading-insert', input.value === '# 标题', input.value);
    check('heading-selection', input.selectionStart === 2, input.selectionStart);

    input.value = '居中';
    input.setSelectionRange(0, 0);
    buttons.find(b => b.dataset.md === 'center').click();
    check('align-insert', input.value === ':::center\n居中\n:::\n', JSON.stringify(input.value));
    check('align-selection', input.selectionStart === 10 && input.selectionEnd === 12, [input.selectionStart, input.selectionEnd]);

    input.value = '1. 第一项';
    input.setSelectionRange(6, 6);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    check('ordered-auto-next', input.value === '1. 第一项\n2. ', JSON.stringify(input.value));
    check('ordered-auto-caret', input.selectionStart === 10, input.selectionStart);

    input.value = '';
    input.setSelectionRange(0, 0);
    buttons.find(b => b.dataset.md === 'image').click();
    check('image-picker-bridge', typeof window.ff.pickNoteImage === 'function', typeof window.ff.pickNoteImage);

    const token = 'R31便签';
    input.value = `==${token}== **加粗**\n1. 第一项\n2. 第二项`;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    page.querySelector('[data-ref="add"]').click();
    await sleep(220);
    const saved = (ff.store.get().notes || []).find(n => n.text.includes(token));
    noteId = saved ? saved.id : '';
    check('note-saved', !!saved, !!saved);
    const card = noteId ? page.querySelector(`.note-card[data-id="${noteId}"]`) : null;
    const html = card ? card.querySelector('.note-text').innerHTML : '';
    check('note-card-markdown', html.includes('<mark>R31便签</mark>') && html.includes('<strong>加粗</strong>') && html.includes('<ol'), html.slice(0, 160));
    check('note-card-no-raw', !html.includes('==R31便签==') && !html.includes('**加粗**'), html.slice(0, 160));

    const search = page.querySelector('[data-ref="search"]');
    search.value = token;
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(80);
    const visible = page.querySelectorAll('.note-card').length;
    check('search-strip-markdown', visible === 1, visible);
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(80);

    buttonEdit: {
      const c = page.querySelector(`.note-card[data-id="${noteId}"]`);
      if (!c) { check('edit-card', false, 'card missing'); break buttonEdit; }
      c.querySelector('[data-act="edit"]').click();
    }
    await sleep(180);
    const dialogToolbar = document.querySelector('#dialog-host .md-toolbar');
    const dialogArea = document.querySelector('#dialog-host .dialog-textarea');
    check('dialog-toolbar', !!(dialogToolbar && dialogToolbar.querySelectorAll('.md-btn').length === 13), !!dialogToolbar);
    check('dialog-value', !!dialogArea && dialogArea.value.includes(token), dialogArea && dialogArea.value);
    const cancel = document.querySelector('#dialog-host .dialog-actions .btn-ghost');
    if (cancel) cancel.click();
    await sleep(80);
    check('dialog-closed', !document.querySelector('#dialog-host .dialog'), true);

    if (noteId) {
      ff.store.commit('note:del', (d) => { d.notes = (d.notes || []).filter(n => n.id !== noteId); });
      await sleep(80);
    }
    check('cleanup', !(ff.store.get().notes || []).some(n => n.id === noteId), !noteId);
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', pass: false, detail: e && e.message ? e.message : String(e) });
  }
  return out;
})();
