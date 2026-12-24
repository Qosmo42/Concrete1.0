// 验证白噪音 · Lofi 的第三个 B 站直播页能否在 iframe 里真正加载。
// 只读检查：切到 noise 页、点第三个标签、等 12 秒，回传 iframe 状态，不改数据。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  registry.activate('noise');
  await sleep(700);

  const btn = document.querySelector('.noise-seg .seg-btn[data-tab="bili"]');
  if (!btn) return { ok: false, reason: '找不到 B 站直播标签' };
  btn.click();
  await sleep(600);
  const startBtn = document.querySelector('[data-ref="startBili"]');
  if (startBtn) startBtn.click();
  await sleep(12000);

  const frame = document.querySelector('.noise-frame');
  const loading = document.querySelector('[data-ref="loading"]');
  const fallback = document.querySelector('[data-ref="fallback"]');
  const active = document.querySelector('.noise-seg .seg-btn.is-active');
  const rect = frame ? frame.getBoundingClientRect() : null;
  return {
    ok: !!frame,
    tab: active ? active.dataset.tab : null,
    src: frame ? frame.src : null,
    frameConnected: !!(frame && frame.isConnected),
    loadingConnected: !!(loading && loading.isConnected),
    loadingDisplay: loading ? loading.style.display : null,
    fallbackHidden: fallback ? fallback.hidden : null,
    rect: rect ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null,
    hintHasBili: (document.querySelector('.noise-hint') || {}).textContent.indexOf('B 站直播') >= 0,
  };
})()
