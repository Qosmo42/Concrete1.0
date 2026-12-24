// 临时诊断：切走白噪音页后，未播放的 webview 是否被释放；播放中的是否保留。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  await sleep(3000);
  registry.activate('noise');
  await sleep(5000);
  const frame = document.querySelector('.noise-frame');
  let audible = null;
  try { audible = frame ? frame.isCurrentlyAudible() : null; } catch (e) { audible = String(e.message); }
  const before = { tab: (document.querySelector('.noise-seg .seg-btn.is-active') || {}).dataset, frame: !!frame, audible };
  registry.activate('tasks');
  await sleep(2600);
  const hidden = {
    active: registry.activeId,
    frame: !!document.querySelector('.noise-frame'),
    connected: !!(document.querySelector('.noise-frame') && document.querySelector('.noise-frame').isConnected),
    loading: (document.querySelector('[data-ref="loading"]') || {}).style && document.querySelector('[data-ref="loading"]').style.display,
  };
  registry.activate('noise');
  await sleep(2500);
  const shown = { frame: !!document.querySelector('.noise-frame'), audible: (() => { try { return document.querySelector('.noise-frame').isCurrentlyAudible(); } catch (e) { return String(e.message); } })() };
  return { before, hidden, shown, ok: true };
})();
