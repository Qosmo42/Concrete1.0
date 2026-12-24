// 验证“清空所有数据”会先落盘并留一份可读备份，再执行清空。
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const before = Date.now();
  ff.store.commit('qa:clear-seed', (d) => {
    d.tasks.push({ id: 'qa-clear-seed', title: '清空前必须备份', done: false, createdAt: before, planDate: '2026-11-16' });
  });
  ff.registry.activate('settings');
  await sleep(350);

  const btn = document.querySelector('[data-ref="clearAll"]');
  const out = { buttonFound: !!btn };
  if (!btn) return { ...out, ok: false };
  btn.click();
  await sleep(600);
  const dialogText = document.querySelector('#dialog-host .dialog')?.textContent || '';
  out.dialogText = dialogText.replace(/\s+/g, ' ').slice(0, 160);
  out.dialogHasBackupNote = dialogText.includes('会先自动备份');
  document.querySelector('#dialog-host .dialog .btn-danger')?.click();
  await sleep(900);

  out.tasksAfter = ff.store.get().tasks.length;
  out.sessionsAfter = ff.store.get().sessions.length;
  const list = await window.ff.backupList();
  const manuals = ((list && list.files) || []).filter((f) => f.kind === 'manual');
  out.manualCount = manuals.length;
  out.lastManual = manuals[0]?.name || '';
  out.lastManualReadable = false;
  if (out.lastManual) {
    const read = await window.ff.backupRead(out.lastManual);
    let parsed = null;
    try { parsed = read && read.ok ? JSON.parse(read.text) : null; } catch (e) { parsed = null; }
    out.lastManualReadable = !!(parsed && Array.isArray(parsed.tasks));
    out.backupHadSeedTask = !!(parsed && parsed.tasks.some((t) => t.title === '清空前必须备份'));
  }
  out.activeAfter = ff.registry.activeId;
  out.ok = !!(out.buttonFound && out.dialogHasBackupNote && out.tasksAfter === 0 && out.sessionsAfter === 0
    && out.manualCount >= 1 && out.lastManualReadable && out.backupHadSeedTask && out.activeAfter === 'settings');
  return out;
})();
