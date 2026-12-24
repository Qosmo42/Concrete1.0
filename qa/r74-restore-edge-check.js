/* 第四轮边界：备份恢复的异常结构 / 只读保护，以及恢复后保留当前页面。 */
(async () => {
  const { store, registry, bus } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const host = document.getElementById('dialog-host');
  const dialogTitle = () => {
    const h = host && host.querySelector('.dialog h3');
    return h ? h.textContent : '';
  };
  const findRestoreButton = () => [...document.querySelectorAll('button')]
    .find(b => (b.textContent || '').replace(/\s+/g, '').includes('从备份恢复'));
  const clickPrimary = () => {
    const b = host && host.querySelector('.dialog .dialog-actions .btn-primary, .dialog .dialog-actions .btn-danger');
    if (b) b.click();
  };

  const original = JSON.parse(store.snapshotText());
  const realMeta = store.meta;
  try {
    // 清掉启动时可能自动弹的每日礼物，避免干扰恢复确认框。
    host.hidden = true;
    host.innerHTML = '';
    registry.activate('settings');
    await sleep(350);
    check('settings-page-active', registry.activeId === 'settings', { activeId: registry.activeId });
    const btn = findRestoreButton();
    check('restore-button-present', !!btn, { hasBtn: !!btn });
    if (!btn) throw new Error('找不到从备份恢复按钮');
    btn.click();
    await sleep(500);
    check('restore-confirm-open', dialogTitle().includes('恢复到'), { title: dialogTitle() });
    clickPrimary();
    await sleep(800);

    const data = store.get();
    const hit = (data.sessions || []).find(s => s.id === 's_r74_restore');
    check('restore-session-applied', !!hit, { found: !!hit, sessions: (data.sessions || []).length });
    check('restore-settings-normalized', !!data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings),
      { type: typeof data.settings });
    check('restore-keeps-current-page', data.settings && data.settings.ui && data.settings.ui.lastPage === 'settings',
      { lastPage: data.settings && data.settings.ui && data.settings.ui.lastPage });

    // 只读保护下点击恢复：不应再弹确认框，也不应替换数据。
    store.replace(original, 'qa-r74-ready-restore');
    await sleep(200);
    store.meta = () => ({ ...realMeta(), ready: false });
    host.hidden = true;
    host.innerHTML = '';
    const beforeCount = (store.get().sessions || []).length;
    const btn2 = findRestoreButton();
    if (btn2) btn2.click();
    await sleep(500);
    check('readonly-no-confirm-dialog', !dialogTitle().includes('恢复到'), { title: dialogTitle() });
    check('readonly-no-data-change', (store.get().sessions || []).length === beforeCount,
      { before: beforeCount, after: (store.get().sessions || []).length });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    try { host.hidden = true; host.innerHTML = ''; } catch (e) { /* 忽略 */ }
    try { store.meta = realMeta; } catch (e) { /* 忽略 */ }
    try { store.replace(original, 'qa-r74-final-restore'); } catch (e) { /* 忽略 */ }
    try { bus.emit('settings:changed'); } catch (e) { /* 忽略 */ }
  }
  return out;
})()
