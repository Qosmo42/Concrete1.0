/* r130 便签表情：工具栏入口 + 二级面板 + 上下滚动 + 插入正文 + 编辑弹窗同样可用。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: Boolean(pass), detail: detail == null ? '' : String(detail) });
  };
  let base = null;
  try {
    base = JSON.parse(JSON.stringify(store.get()));
    store.replace({}, 'qa-r130-notes-reset');
    await sleep(250);
    store.commit('qa-r130-notes-seed', (d) => {
      d.notes = [
        { id: 'qa-r130-n1', text: '第一条便签，用来测试表情按钮。', pinned: true, createdAt: Date.now() - 3600000, updatedAt: Date.now() - 600000 },
        { id: 'qa-r130-n2', text: '第二条便签。', pinned: false, createdAt: Date.now() - 86400000, updatedAt: Date.now() - 7200000 },
      ];
    });
    registry.setEnabled('notes', false);
    registry.setEnabled('notes', true);
    registry.activate('notes');
    await sleep(700);

    const page = await waitFor(() => document.querySelector('.notes-page'));
    if (!page) throw new Error('便签页没有挂载');
    const ta = page.querySelector('.note-input');
    const trigger = page.querySelector('.md-btn[data-md="emoji"]');
    check('便签工具栏有表情按钮', !!trigger, trigger ? trigger.textContent : 'missing');
    if (!trigger) throw new Error('表情按钮不存在');

    ta.value = '';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    trigger.click();
    await sleep(300);
    const pop = document.querySelector('.emoji-pop');
    check('点击后打开二级面板', !!pop, !!pop);
    if (!pop) throw new Error('表情面板没有打开');
    const grid = pop.querySelector('.emoji-grid');
    const items = pop.querySelectorAll('.emoji-item');
    check('面板复用日历同一套 200 个表情', items.length === 200, items.length);
    check('面板内可上下滚动', grid.scrollHeight > grid.clientHeight + 2, grid.scrollHeight + '/' + grid.clientHeight);
    check('面板在视口内', (() => { const r = pop.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1; })(), (() => { const r = pop.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); })());

    const leaf = [...items].find(b => b.textContent === '🌿');
    check('表情面板包含日历里的植物表情', !!leaf, leaf ? leaf.textContent : 'missing');
    if (leaf) leaf.click();
    await sleep(250);
    check('选中表情后写入正文', ta.value.includes('🌿'), ta.value);
    check('选中后自动关闭面板', !document.querySelector('.emoji-pop'), !!document.querySelector('.emoji-pop'));
    check('选中后焦点回到正文', document.activeElement === ta, document.activeElement && document.activeElement.className);
    check('字数提示同步更新', ta.value.length > 0 && (page.querySelector('[data-ref="hint"]')?.textContent || '').startsWith(String(ta.value.length)), page.querySelector('[data-ref="hint"]')?.textContent);

    trigger.click();
    await sleep(200);
    const beforeEsc = ta.value;
    const active = document.activeElement;
    if (active && active.classList.contains('emoji-item')) {
      active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    await sleep(200);
    check('Esc 可关闭表情面板', !document.querySelector('.emoji-pop'), !!document.querySelector('.emoji-pop'));
    check('Esc 关闭不写入正文', ta.value === beforeEsc, beforeEsc + ' -> ' + ta.value);

    // 编辑便签的输入弹窗使用同一个 Markdown 工具栏，也应能打开表情面板
    page.querySelector('.note-card [data-act="edit"]').click();
    const dlg = await waitFor(() => document.querySelector('#dialog-host .dialog .dialog-textarea'));
    check('编辑便签弹窗已打开', !!dlg, !!dlg);
    if (dlg) {
      const editTrigger = document.querySelector('#dialog-host .dialog .md-btn[data-md="emoji"]');
      check('编辑弹窗工具栏也有表情按钮', !!editTrigger, !!editTrigger);
      if (editTrigger) {
        editTrigger.click();
        await sleep(250);
        const editPop = document.querySelector('.emoji-pop');
        check('编辑弹窗上能打开表情二级面板', !!editPop, !!editPop);
        if (editPop) {
          const sun = [...editPop.querySelectorAll('.emoji-item')].find(b => b.textContent === '🌞');
          if (sun) sun.click();
          await sleep(200);
          check('编辑弹窗插入表情', dlg.value.includes('🌞'), dlg.value);
        }
      }
      const cancel = document.querySelector('#dialog-host .dialog-actions .btn-ghost');
      if (cancel) cancel.click();
      await sleep(200);
    }

    out.ok = out.checks.every(c => c.pass);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  } finally {
    if (base) {
      try { store.replace(base, 'qa-r130-notes-restore'); } catch (e) { }
    }
  }
  return out;
})()
