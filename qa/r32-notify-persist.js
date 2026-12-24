/* 第三轮：发送一条可留存的通知后立即结束进程，用于验证“点通知直达 TomaPlan” */
(async () => {
  await new Promise(r => setTimeout(r, 500));
  const r = await window.ff.notify({
    title: 'TomaPlan 点击直达验收',
    body: '这条通知发送后进程会退出；点击它应启动 TomaPlan.exe 并显示主窗口。',
  });
  return { ok: true, notify: r };
})();
