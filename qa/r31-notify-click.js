/* 第三轮：打包版通知点击验收（FF_EVAL，主窗口 --hidden） */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  await sleep(500);
  const r = await window.ff.notify({
    title: 'TomaPlan 通知点击验收',
    body: '请点击这条通知：应显示并聚焦 TomaPlan 主窗口',
  });
  await sleep(90000);
  return { ok: true, notify: r };
})();
