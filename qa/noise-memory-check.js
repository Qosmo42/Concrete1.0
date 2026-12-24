// 内存优化专项：B 站直播默认按需加载；加载后切走会释放，回来再次按需加载。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  try { localStorage.setItem('ff:noise:tab', 'bili'); } catch (e) { /* 忽略 */ }
  registry.activate('noise');
  await sleep(1200);
  const start = document.querySelector('[data-ref="start"]');
  const initial = {
    frame: !!document.querySelector('.noise-frame'),
    startVisible: !!(start && !start.hidden),
  };
  const startBtn = document.querySelector('[data-ref="startBili"]');
  if (!startBtn) return { ok: false, error: '缺少加载按钮', initial };
  startBtn.click();
  await sleep(9000);
  const frame = document.querySelector('.noise-frame');
  const loaded = { frame: !!frame, connected: !!(frame && frame.isConnected) };
  registry.activate('tasks');
  await sleep(2500);
  const hidden = { frame: !!document.querySelector('.noise-frame') };
  registry.activate('noise');
  await sleep(1200);
  const after = document.querySelector('[data-ref="start"]');
  const shown = {
    frame: !!document.querySelector('.noise-frame'),
    startVisible: !!(after && !after.hidden),
  };
  return { initial, loaded, hidden, shown, ok: !initial.frame && initial.startVisible && loaded.frame && !hidden.frame && !shown.frame && shown.startVisible };
})();
