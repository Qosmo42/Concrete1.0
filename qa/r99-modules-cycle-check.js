/* R99 全插件轮转检修：
   逐个激活所有模块，检查 mount 不报错、页面宿主始终只有一个；
   切页/关插件后没有残留弹窗、keepalive、webview 或全局 body 状态。
*/
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const roots = () => document.querySelectorAll('#page-host > .page-host').length;
  const keeps = () => document.querySelectorAll('.page-keepalive').length;
  const webviews = () => document.querySelectorAll('webview').length;
  const dialogs = () => document.querySelectorAll('#dialog-host .dialog, #dialog-host [role="dialog"]').length;
  const bodyFlags = () => ['wb-focus', 'tarot-open', 'is-focus-mode', 'garden-sharing', 'note-float-open']
    .filter((c) => document.body.classList.contains(c));
  const mods = registry.list().map((m) => m.id);
  let base = null;

  try {
    base = store.get();
    store.replace({}, 'qa-r99-module-cycle');
    await waitFor(() => registry.activeId, 12000);
    check('module-count', mods.length >= 13, mods.join(','));
    check('all-unique', new Set(mods).size === mods.length, mods.length);

    for (const id of mods) {
      const ok = registry.activate(id);
      const mounted = await waitFor(() => (registry.activeId === id ? document.querySelector('#page-host > .page-host') : null), 12000);
      await sleep(id === 'whiteboard' ? 500 : 220);
      check('mount-' + id, ok === true && !!mounted, { active: registry.activeId, roots: roots() });
      if (!mounted) continue;
      check('single-root-' + id, roots() === 1 + keeps(), { roots: roots(), keeps: keeps() });
      check('no-dialog-leak-' + id, dialogs() === 0, dialogs());
      check('no-body-flag-' + id, bodyFlags().length === 0, bodyFlags());
      // 页面本身不该把导航或弹窗留在别的模块里
      check('active-id-' + id, registry.activeId === id, registry.activeId);
    }

    // 回切到最常用的几个页面，确认 keepalive 只有一个且不会叠根
    for (const id of ['pomodoro', 'tasks', 'forest', 'settings', 'noise', 'tasks']) {
      registry.activate(id);
      await sleep(240);
      check('switch-' + id, registry.activeId === id && roots() === 1 + keeps(), { active: registry.activeId, roots: roots(), keeps: keeps() });
    }
    check('keepalive-le-count', keeps() <= 1, keeps());
    check('webview-le-count', webviews() <= 1, webviews());
    check('dialog-le-count', dialogs() === 0, dialogs());

    // 关闭 / 重开非核心插件，导航和宿主都要恢复
    for (const id of ['weather', 'noise', 'toolkit', 'notes', 'whiteboard', 'ddl', 'weekly', 'stats', 'calendar']) {
      if (!registry.isEnabled(id)) continue;
      const off = registry.setEnabled(id, false);
      await sleep(180);
      check('disable-' + id, off === true && registry.isEnabled(id) === false, off);
      const on = registry.setEnabled(id, true);
      await sleep(160);
      check('reenable-' + id, on === true && registry.isEnabled(id) === true, on);
    }
    check('settings-locked-r99', registry.setEnabled('settings', false) === false && registry.isEnabled('settings') === true);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
    out.ok = false;
  } finally {
    try { store.replace(base || {}, 'qa-r99-module-cycle-restore'); } catch (e) { /* 忽略 */ }
  }
  return out;
})()
