// 设置页备份文案专项：14 天说明、状态后缀与首次引导文案都要同步。
(async () => {
  const R = {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  registry.activate('settings');
  await sleep(900);
  const notes = [...document.querySelectorAll('.set-note')].map(x => x.textContent || '');
  R.note14 = notes.some(t => t.includes('最多保留 14 天') && t.includes('手动备份') && t.includes('升级前'));
  const status = document.querySelector('[data-ref="backupText"]');
  R.statusText = status ? status.textContent : '';
  R.status14 = /保留 14 天/.test(R.statusText);
  R.pageHasNoSeven = !document.body.innerText.includes('最多保留 7 天');
  const guide = await import('app://local/core/guide.js');
  R.guideExport = Object.keys(guide);
  R.ok = R.note14 && R.status14 && R.pageHasNoSeven;
  return R;
})();
