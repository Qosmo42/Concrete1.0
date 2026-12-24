// 打开便签小窗并停留几秒，让 FF_MINI_SHOT 抓图
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  await sleep(1200);
  const { registry } = window.__ff;
  registry.activate('notes');
  await sleep(300);
  const btn = document.querySelector('[data-ref="mini"]');
  if (btn) btn.click();
  await sleep(5000);
  return { opened: !!(btn && btn.textContent.includes('关闭')) };
})();
