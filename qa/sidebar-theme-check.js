// 侧边栏深浅色按钮：点一下要真的切主题、写进存档、图标跟着换。
(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const btn = document.getElementById('sidebarTheme');
  const checks = [];
  checks.push({ name: '按钮存在', pass: !!btn, detail: btn ? btn.getAttribute('aria-label') : 'missing' });
  if (!btn) return { checks };

  const before = document.documentElement.dataset.theme;
  const labelBefore = btn.getAttribute('aria-label');
  btn.click();
  await wait(320);
  const after = document.documentElement.dataset.theme;
  const stored = ff.store.get().settings.app.theme;
  const labelAfter = btn.getAttribute('aria-label');

  checks.push({ name: '主题已切换', pass: before !== after, detail: before + ' -> ' + after });
  checks.push({ name: '存档同步', pass: stored === after, detail: 'store=' + stored });
  checks.push({ name: '提示语跟着换', pass: labelBefore !== labelAfter, detail: labelBefore + ' -> ' + labelAfter });

  // 点回去，别把截图存档留在深色
  btn.click();
  await wait(320);
  checks.push({ name: '可往返', pass: document.documentElement.dataset.theme === before, detail: document.documentElement.dataset.theme });
  return { ok: checks.every(c => c.pass), errors: checks.filter(c => !c.pass).map(c => ({ name: c.name, detail: c.detail || '' })), checks, out: { before, after, stored, labelBefore, labelAfter } };
})();
