/* 手动备份必须包含刚刚改过、还没等到 500ms 防抖落盘的数据。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const waitFor = async (fn, timeout = 3000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = await fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  const out = { ok: false };
  try {
    store.replace({}, 'qa-backup-race');
    await sleep(350);
    registry.activate('settings');
    await waitFor(() => document.querySelector('[data-ref="backupNow"]'), 15000);
    await sleep(250);

    const title = '刚改完就备份-' + Date.now();
    store.commit('qa:backup-race', (d) => {
      if (!Array.isArray(d.tasks)) d.tasks = [];
      d.tasks.push({ id: 'qa-backup-race', title, done: false, createdAt: Date.now(), date: '2026-11-16' });
    });

    // 不等待防抖：立刻点“立即备份”，验证备份读取的是内存最新状态。
    const before = new Set(((await window.ff.backupList()).files || []).map((f) => f.name));
    const btn = document.querySelector('[data-ref="backupNow"]');
    out.buttonFound = !!btn;
    if (btn) btn.click();

    const manual = await waitFor(async () => {
      const list = await window.ff.backupList();
      const files = ((list && list.files) || []).filter((f) => /^store-manual-\d+\.json$/.test(f.name) && !before.has(f.name));
      return files.length ? files.sort((a, b) => (a.name < b.name ? 1 : -1))[0] : null;
    }, 4000);
    out.lastFile = manual && manual.name;
    if (manual) {
      const r = await window.ff.backupRead(manual.name);
      out.readOk = !!(r && r.ok);
      const parsed = out.readOk ? JSON.parse(r.text) : null;
      out.titleInBackup = !!(parsed && Array.isArray(parsed.tasks) &&
        parsed.tasks.some((t) => t.title === title));
    }
    out.ok = out.buttonFound && out.lastFile && out.readOk && out.titleInBackup;

    // 同一秒内连点第二次：必须再生成一份，而不是覆盖上一份。
    const title2 = '连点第二次-' + Date.now();
    store.commit('qa:backup-race-2', (d) => {
      d.tasks.push({ id: 'qa-backup-race-2', title: title2, done: false, createdAt: Date.now(), date: '2026-11-16' });
    });
    const btn2 = document.querySelector('[data-ref="backupNow"]');
    if (btn2) btn2.click();
    const list2 = await waitFor(async () => {
      const list = await window.ff.backupList();
      const files = ((list && list.files) || []).filter((f) => f.kind === 'manual');
      return files.length >= 2 ? list : null;
    }, 3000);
    const manuals2 = ((list2 && list2.files) || []).filter((f) => f.kind === 'manual');
    out.manualCount = manuals2.length;
    out.secondBackupCreated = manuals2.length >= 2;
    out.ok = !!(out.ok && out.secondBackupCreated);
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
