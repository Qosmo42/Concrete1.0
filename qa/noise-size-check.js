(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  if (registry.activeId !== 'noise') registry.activate('noise');
  await sleep(1200);
  const btn = document.querySelector('.noise-seg .seg-btn[data-tab="noise"]');
  if (btn && !btn.classList.contains('is-active')) btn.click();
  await sleep(4000);
  const wv = document.querySelector('.noise-frame');
  const wrap = document.querySelector('.noise-frame-wrap');
  const box = wv.getBoundingClientRect();
  const css = getComputedStyle(wv);
  let guest = null;
  try {
    guest = await wv.executeJavaScript('({w:innerWidth,h:innerHeight,docH:document.documentElement.clientHeight,bodyH:document.body.scrollHeight,scrollY:scrollY,hero:!!document.querySelector("main")})', true);
  } catch (e) { guest = String(e.message); }
  return {
    webview: { w: Math.round(box.width), h: Math.round(box.height), cssH: css.height, display: css.display, flex: css.flex },
    wrap: { w: Math.round(wrap.getBoundingClientRect().width), h: Math.round(wrap.getBoundingClientRect().height) },
    guest,
    devicePixelRatio: window.devicePixelRatio,
  };
})();
