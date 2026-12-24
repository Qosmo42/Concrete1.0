(async () => {
  const info = await window.ff.info();
  const guard = await window.ff.dataGuardCheck();
  const norm = (v) => String(v || '').replace(/\//g, '\\').toLowerCase();
  const dataDir = norm(info.dataDir);
  const storePath = norm(info.storePath);
  const real = norm(info.realDataDir);

  const invalid = await window.ff.saveStore('{"sessions":');
  const store = window.__ff && window.__ff.store;
  const original = store ? JSON.parse(JSON.stringify(store.get())) : null;
  const probe = original ? JSON.parse(JSON.stringify(original)) : null;
  if (probe) {
    probe.settings = probe.settings || {};
    probe.settings.app = probe.settings.app || {};
    // 只改设置，不改任务 / 记录数量：这样快照只能来自显式 reason，而不是“数量腰斩”兜底。
    probe.settings.app.fontScale = 1.01;
  }

  const before = await window.ff.backupList();
  const beforeNames = new Set(((before && before.files) || []).map((f) => f.name));
  store.replace(probe, 'import');
  const importedFlush = await store.flushNow();
  const after = await window.ff.backupList();
  const prewrite = ((after && after.files) || []).find((f) => f.kind === 'preoverwrite' && !beforeNames.has(f.name));
  store.replace(original, 'restore');
  const restoredFlush = await store.flushNow();

  const checks = [
    { name: 'QA 模式', pass: info.qaMode === true, detail: String(info.qaMode) },
    { name: '数据模式 eval', pass: info.dataMode === 'eval', detail: String(info.dataMode) },
    { name: '数据目录在 qa/test-data', pass: dataDir.includes('\\qa\\test-data'), detail: info.dataDir },
    { name: '存档在数据目录内', pass: !!storePath && storePath.startsWith(dataDir + '\\'), detail: info.storePath },
    { name: '未指向真实存档', pass: dataDir !== real && !dataDir.startsWith(real + '\\'), detail: info.realDataDir },
    { name: '主进程拒绝真实存档', pass: !!guard && guard.realBlocked === true, detail: JSON.stringify(guard) },
    { name: '主进程放行沙箱', pass: !!guard && guard.sandboxAllowed === true, detail: JSON.stringify(guard) },
    { name: '拒绝坏 JSON', pass: !!invalid && invalid.ok === false, detail: JSON.stringify(invalid) },
    { name: '导入写入并落盘', pass: !!importedFlush, detail: String(importedFlush) },
    { name: '写前快照已生成', pass: !!prewrite, detail: prewrite ? prewrite.name : '没有新的 preoverwrite 快照' },
    { name: '恢复写回并落盘', pass: !!restoredFlush, detail: String(restoredFlush) },
  ];
  return {
    ok: checks.every((c) => c.pass),
    checks,
    dataMode: info.dataMode,
    dataDir: info.dataDir,
    storePath: info.storePath,
    realDataDir: info.realDataDir,
  };
})();
